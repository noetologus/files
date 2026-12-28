/* UOEE Atlas v2.0 — граф на canvas: пан, зум, LOD, лассо, минимапа, HUD. */
import { loc, shortIri } from "./10_core.js";
import {
  fitView, hitTest, labelsFor, lodLevel, nodesInFrame, nodesInPolygon, nodesInRect, screenToWorld,
} from "./40_layout.js";

const KIND_VAR = {
  class: "--c-class", objectProperty: "--c-objectProperty", datatypeProperty: "--c-datatypeProperty",
  annotationProperty: "--c-annotationProperty", individual: "--c-individual", datatype: "--c-datatype",
};

function readColors(root) {
  const styles = getComputedStyle(root || document.documentElement);
  const colors = {};
  for (const [kind, variable] of Object.entries(KIND_VAR)) colors[kind] = styles.getPropertyValue(variable).trim() || "#888";
  colors.edge = styles.getPropertyValue("--graph-edge").trim() || "#999";
  colors.ink = styles.getPropertyValue("--graph-ink").trim() || "#eee";
  colors.bg = styles.getPropertyValue("--graph-bg").trim() || "#111";
  colors.accent = styles.getPropertyValue("--accent").trim() || "#0aa";
  colors.sel = styles.getPropertyValue("--sel").trim() || "#fd8";
  return colors;
}

export class GraphView {
  constructor(canvas, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.options = options || {};
    this.model = null;
    this.layout = { positions: {}, nodes: [], edges: [] };
    this.view = { x: 0, y: 0, k: 1 };
    this.selection = [];
    this.lang = "ru";
    this.colors = readColors();
    this.lasso = null;
    this.spaceDown = false;
    this.drag = null;
    this.frameTimes = [];
    this.bind();
  }

  bind() {
    const canvas = this.canvas;
    this.onWheel = (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const before = screenToWorld(this.view, px, py);
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const k = Math.max(0.12, Math.min(4, this.view.k * factor));
      this.view = { k, x: px - before.x * k, y: py - before.y * k };
      this.draw();
      this.options.onView && this.options.onView(this.view);
    };
    this.onDown = (event) => {
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const alt = event.altKey;
      const world = screenToWorld(this.view, px, py);
      const hit = hitTest(this.layout, this.view, px, py, 16);
      if (this.lasso) {
        this.lasso.start = [px, py];
        this.lasso.points = [[px, py]];
        this.lasso.live = 0;
        return;
      }
      if (alt && hit) {
        this.drag = { mode: "relation", from: hit, x: px, y: py };
        return;
      }
      if (event.button === 1 || this.spaceDown) {
        this.drag = { mode: "pan", x: px, y: py, startX: this.view.x, startY: this.view.y };
        canvas.style.cursor = "grabbing";
        return;
      }
      if (hit) {
        if (event.shiftKey) {
          const next = this.selection.includes(hit) ? this.selection.filter((iri) => iri !== hit) : [...this.selection, hit];
          this.setSelection(next);
        } else {
          this.setSelection([hit]);
        }
        this.drag = { mode: "pan", x: px, y: py, startX: this.view.x, startY: this.view.y, moved: false };
        return;
      }
      this.drag = { mode: "pan", x: px, y: py, startX: this.view.x, startY: this.view.y, moved: false, empty: true };
      canvas.style.cursor = "grabbing";
    };
    this.onMove = (event) => {
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      if (this.lasso && this.lasso.start) {
        this.lasso.points = [this.lasso.start, [px, py]];
        this.lasso.live = nodesInRect(this.layout, this.view, this.lasso.start[0], this.lasso.start[1], px, py).length;
        this.draw();
        this.options.onLasso && this.options.onLasso(this.lasso.live);
        return;
      }
      if (!this.drag) {
        const hit = hitTest(this.layout, this.view, px, py, 14);
        canvas.style.cursor = this.lasso ? "crosshair" : (hit ? "pointer" : "grab");
        if (hit && this.options.onHover) this.options.onHover(hit, px, py);
        return;
      }
      if (this.drag.mode === "pan") {
        this.view = { ...this.view, x: this.drag.startX + (px - this.drag.x), y: this.drag.startY + (py - this.drag.y) };
        if (Math.abs(px - this.drag.x) + Math.abs(py - this.drag.y) > 3) this.drag.moved = true;
        this.draw();
      } else if (this.drag.mode === "relation") {
        this.draw(this.drag, { x: px, y: py });
      }
    };
    this.onUp = (event) => {
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      if (this.lasso && this.lasso.start && this.lasso.points && this.lasso.points.length > 1) {
        const hits = nodesInRect(this.layout, this.view, this.lasso.start[0], this.lasso.start[1], px, py);
        this.lasso = null;
        canvas.classList.remove("lasso");
        this.setSelection(hits);
        this.options.onLassoEnd && this.options.onLassoEnd(hits);
        this.draw();
        return;
      }
      if (this.drag && this.drag.mode === "relation") {
        const target = hitTest(this.layout, this.view, px, py, 18);
        const from = this.drag.from;
        this.drag = null;
        if (target && target !== from && this.options.onRelation) this.options.onRelation(from, target);
        this.draw();
        return;
      }
      if (this.drag && this.drag.empty && !this.drag.moved) this.setSelection([]);
      this.drag = null;
      canvas.style.cursor = this.lasso ? "crosshair" : "grab";
      this.options.onView && this.options.onView(this.view);
    };
    this.onDouble = (event) => {
      const rect = canvas.getBoundingClientRect();
      const hit = hitTest(this.layout, this.view, event.clientX - rect.left, event.clientY - rect.top, 16);
      if (hit) this.options.onOpen && this.options.onOpen(hit);
      else this.fit();
    };
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("mousedown", this.onDown);
    canvas.addEventListener("mousemove", this.onMove);
    window.addEventListener("mouseup", this.onUp);
    canvas.addEventListener("dblclick", this.onDouble);
    this.onKey = (event) => {
      if (event.code === "Space" && event.target === canvas) { this.spaceDown = true; event.preventDefault(); }
    };
    this.onKeyUp = (event) => { if (event.code === "Space") this.spaceDown = false; };
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    this.resizeObserver = new ResizeObserver(() => this.draw());
    this.resizeObserver.observe(canvas);
  }

  destroy() {
    window.removeEventListener("mouseup", this.onUp);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    if (this.resizeObserver) this.resizeObserver.disconnect();
  }

  setModel(model, lang) {
    this.model = model;
    this.lang = lang || this.lang;
  }

  setLayout(layout) {
    this.layout = layout;
  }

  setSelection(selection) {
    this.selection = selection || [];
    this.draw();
    this.options.onSelect && this.options.onSelect(this.selection);
  }

  setView(view) {
    this.view = view;
    this.draw();
  }

  toggleLasso(force) {
    const next = force == null ? !this.lasso : force;
    this.lasso = next ? { points: null, live: 0 } : null;
    this.canvas.classList.toggle("lasso", Boolean(next));
    this.draw();
    return Boolean(next);
  }

  fit(width, height) {
    const rect = this.canvas.getBoundingClientRect();
    this.view = fitView(this.layout, width || rect.width, height || rect.height);
    this.draw();
    this.options.onView && this.options.onView(this.view);
    return this.view;
  }

  zoomBy(factor) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const before = screenToWorld(this.view, cx, cy);
    const k = Math.max(0.12, Math.min(4, this.view.k * factor));
    this.view = { k, x: cx - before.x * k, y: cy - before.y * k };
    this.draw();
    this.options.onView && this.options.onView(this.view);
  }

  centerOn(iri) {
    const point = this.layout.positions[iri];
    if (!point) return;
    const rect = this.canvas.getBoundingClientRect();
    const k = Math.max(0.7, this.view.k);
    this.view = { k, x: rect.width / 2 - point.x * k, y: rect.height / 2 - point.y * k };
    this.draw();
    this.options.onView && this.options.onView(this.view);
  }

  labelOf(iri) {
    const entity = this.model && this.model.entities[iri];
    if (!entity) return shortIri(iri);
    return loc(entity.label, this.lang) || shortIri(iri);
  }

  draw(relationDrag, cursor) {
    const started = performance.now();
    const canvas = this.canvas;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = this.colors.bg;
    ctx.fillRect(0, 0, rect.width, rect.height);
    if (!this.model) { this.frameTimes.push(performance.now() - started); return; }
    const view = this.view;
    const level = lodLevel(view.k);
    const selected = new Set(this.selection);
    const labels = labelsFor(this.model, this.layout, view, this.selection);

    ctx.lineWidth = 1;
    for (const [from, to, kind] of this.layout.edges) {
      const a = this.layout.positions[from];
      const b = this.layout.positions[to];
      if (!a || !b) continue;
      const ax = a.x * view.k + view.x;
      const ay = a.y * view.k + view.y;
      const bx = b.x * view.k + view.x;
      const by = b.y * view.k + view.y;
      if ((ax < -40 && bx < -40) || (ay < -40 && by < -40)) continue;
      if ((ax > rect.width + 40 && bx > rect.width + 40) || (ay > rect.height + 40 && by > rect.height + 40)) continue;
      ctx.strokeStyle = this.colors.edge;
      ctx.globalAlpha = selected.has(from) || selected.has(to) ? 0.95 : 0.5;
      ctx.setLineDash(kind === "sub" ? [] : kind === "rel" ? [2, 3] : [5, 4]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    const radiusFor = (iri) => {
      const base = level === "dots" ? 2.2 : 3.4;
      const degree = this.layout.positions[iri]?.d || 0;
      return Math.min(10, base + Math.sqrt(degree) * 0.8);
    };
    for (const iri of this.layout.nodes) {
      const point = this.layout.positions[iri];
      if (!point) continue;
      const x = point.x * view.k + view.x;
      const y = point.y * view.k + view.y;
      if (x < -20 || y < -20 || x > rect.width + 20 || y > rect.height + 20) continue;
      const entity = this.model.entities[iri];
      const kind = entity ? entity.kind : "class";
      const radius = radiusFor(iri);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = this.colors[kind] || this.colors.accent;
      ctx.globalAlpha = selected.has(iri) ? 1 : 0.88;
      ctx.fill();
      if (selected.has(iri)) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = this.colors.sel;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (level !== "dots") {
      ctx.font = "11.5px 'Segoe UI', system-ui, sans-serif";
      ctx.textBaseline = "middle";
      const budget = labels;
      for (const iri of budget) {
        const point = this.layout.positions[iri];
        if (!point) continue;
        const x = point.x * view.k + view.x;
        const y = point.y * view.k + view.y;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) continue;
        const text = this.labelOf(iri);
        const width = ctx.measureText(text).width;
        const isSelected = selected.has(iri);
        ctx.globalAlpha = isSelected ? 0.92 : 0.72;
        ctx.fillStyle = this.colors.bg;
        ctx.fillRect(x + 7, y - 9, width + 6, 15);
        ctx.globalAlpha = 1;
        ctx.fillStyle = isSelected ? this.colors.sel : this.colors.ink;
        ctx.fillText(text, x + 9, y - 1);
      }
    }

    if (this.lasso && this.lasso.start) {
      const [x1, y1] = this.lasso.start;
      const [x2, y2] = this.lasso.points && this.lasso.points.length > 1 ? this.lasso.points[this.lasso.points.length - 1] : this.lasso.start;
      const left = Math.min(x1, x2); const top = Math.min(y1, y2);
      ctx.fillStyle = "rgba(23,184,166,.12)";
      ctx.strokeStyle = this.colors.accent;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(left, top, Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.strokeRect(left, top, Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.setLineDash([]);
    }

    if (relationDrag && cursor) {
      const from = this.layout.positions[relationDrag.from];
      if (from) {
        ctx.strokeStyle = this.colors.sel;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(from.x * view.k + view.x, from.y * view.k + view.y);
        ctx.lineTo(cursor.x, cursor.y);
        ctx.stroke();
      }
    }

    this.drawMinimap(rect, view);
    this.frameTimes.push(performance.now() - started);
    if (this.frameTimes.length > 240) this.frameTimes.shift();
    this.options.onFrame && this.options.onFrame({
      ms: this.frameTimes[this.frameTimes.length - 1],
      nodesInFrame: nodesInFrame(this.layout, view, rect.width, rect.height),
      edges: this.layout.edges.length,
      labels: labels.size,
      level,
    });
  }

  drawMinimap(rect, view) {
    const exit = this.options.minimap;
    if (!exit) return;
    const canvas = exit;
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    const points = Object.values(this.layout.positions);
    if (!points.length) return;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const point of points) {
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
    }
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scale = Math.min((width - 8) / spanX, (height - 8) / spanY);
    const ox = 4 - minX * scale;
    const oy = 4 - minY * scale;
    ctx.fillStyle = this.colors.edge;
    ctx.globalAlpha = 0.5;
    for (const iri of this.layout.nodes) {
      const point = this.layout.positions[iri];
      if (!point) continue;
      ctx.fillRect(point.x * scale + ox, point.y * scale + oy, 1.4, 1.4);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.colors.sel;
    ctx.lineWidth = 1;
    const vx = (-view.x / view.k) * scale + ox;
    const vy = (-view.y / view.k) * scale + oy;
    ctx.strokeRect(vx, vy, (rect.width / view.k) * scale, (rect.height / view.k) * scale);
  }
}

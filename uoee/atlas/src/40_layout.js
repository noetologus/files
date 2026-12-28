/* UOEE Atlas v2.0 — раскладка графа (детерминированная) и уровни детализации. */
import { hash32, rng } from "./10_core.js";

export const LOD = { dots: 0.45, labelsClasses: 0.8 };
export const LABEL_BUDGET = 120;

/** Рёбра раскладки: иерархия + связи-утверждения. */
export function edgesOf(model) {
  const edges = [];
  for (const entity of Object.values(model.entities || {})) {
    for (const parent of entity.sub || []) edges.push([entity.iri, parent, "sub"]);
    for (const target of entity.domain || []) edges.push([entity.iri, target, "domain"]);
    for (const target of entity.range || []) edges.push([entity.iri, target, "range"]);
    for (const target of entity.same || []) edges.push([entity.iri, target, "same"]);
  }
  for (const relation of model.relations || []) edges.push([relation.s, relation.o, "rel"]);
  return edges.filter(([from, to]) => from !== to);
}

/**
 * Раскладка сила-направленная, детерминированная по хешу модели.
 * Возвращает позиции всех узлов до `maxNodes`; остальные считаются скрытыми.
 */
export function layoutModel(model, options) {
  const opts = options || {};
  const width = opts.width || 1200;
  const height = opts.height || 800;
  const maxNodes = opts.maxNodes || 2000;
  const iterations = opts.iterations || 220;
  const seed = opts.seed || hash32(Object.keys(model.entities || {}).join("|"));
  const started = opts.clock ? opts.clock() : 0;
  const allowed = typeof opts.allow === "function" ? opts.allow : () => true;
  const all = Object.keys(model.entities || {}).sort().filter((iri) => allowed(iri));
  const nodes = all.slice(0, maxNodes);
  const index = new Map(nodes.map((iri, position) => [iri, position]));
  const random = rng(seed || 1);
  const count = nodes.length;
  const pos = new Float64Array(count * 2);
  const velocity = new Float64Array(count * 2);
  const radius = Math.min(width, height) * 0.42;

  for (let i = 0; i < count; i += 1) {
    const angle = (i / Math.max(1, count)) * Math.PI * 2 + random() * 0.35;
    const ring = radius * (0.35 + 0.65 * Math.sqrt((i + 1) / Math.max(1, count)));
    pos[i * 2] = width / 2 + Math.cos(angle) * ring;
    pos[i * 2 + 1] = height / 2 + Math.sin(angle) * ring;
  }

  const namedEdges = edgesOf(model).filter(([from, to]) => index.has(from) && index.has(to));
  const edges = namedEdges.map(([from, to, kind]) => [index.get(from), index.get(to), kind === "sub" ? 0.9 : 0.35]);
  const degree = new Float64Array(count);
  for (const [from, to] of edges) { degree[from] += 1; degree[to] += 1; }

  const cell = Math.max(48, Math.sqrt((width * height) / Math.max(1, count)) * 0.9);
  const repulsion = 1400;
  const damping = 0.86;
  let usedIterations = iterations;
  for (let step = 0; step < iterations; step += 1) {
    if (opts.clock && step % 10 === 0 && opts.clock() - started > (opts.budgetMs || 400)) {
      usedIterations = step;
      break;
    }
    const buckets = new Map();
    for (let i = 0; i < count; i += 1) {
      const key = `${Math.floor(pos[i * 2] / cell)}:${Math.floor(pos[i * 2 + 1] / cell)}`;
      const bucket = buckets.get(key);
      if (bucket) bucket.push(i); else buckets.set(key, [i]);
    }
    for (let i = 0; i < count; i += 1) {
      const cx = Math.floor(pos[i * 2] / cell);
      const cy = Math.floor(pos[i * 2 + 1] / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
          const bucket = buckets.get(`${gx}:${gy}`);
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            let dx = pos[i * 2] - pos[j * 2];
            let dy = pos[i * 2 + 1] - pos[j * 2 + 1];
            let distance = Math.hypot(dx, dy);
            if (distance < 0.01) { dx = random() - 0.5; dy = random() - 0.5; distance = 0.5; }
            const force = repulsion / (distance * distance);
            const fx = (dx / distance) * force;
            const fy = (dy / distance) * force;
            velocity[i * 2] += fx; velocity[i * 2 + 1] += fy;
            velocity[j * 2] -= fx; velocity[j * 2 + 1] -= fy;
          }
        }
      }
    }
    for (const [from, to, weight] of edges) {
      const dx = pos[to * 2] - pos[from * 2];
      const dy = pos[to * 2 + 1] - pos[from * 2 + 1];
      const distance = Math.max(1, Math.hypot(dx, dy));
      const target = 90 + 40 * weight;
      const force = ((distance - target) * 0.02) * weight;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      velocity[from * 2] += fx; velocity[from * 2 + 1] += fy;
      velocity[to * 2] -= fx; velocity[to * 2 + 1] -= fy;
    }
    for (let i = 0; i < count; i += 1) {
      const cx = pos[i * 2] - width / 2;
      const cy = pos[i * 2 + 1] - height / 2;
      velocity[i * 2] -= cx * 0.0016;
      velocity[i * 2 + 1] -= cy * 0.0016;
      velocity[i * 2] *= damping;
      velocity[i * 2 + 1] *= damping;
      pos[i * 2] += Math.max(-24, Math.min(24, velocity[i * 2]));
      pos[i * 2 + 1] += Math.max(-24, Math.min(24, velocity[i * 2 + 1]));
    }
  }

  const positions = {};
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (let i = 0; i < count; i += 1) {
    minX = Math.min(minX, pos[i * 2]); maxX = Math.max(maxX, pos[i * 2]);
    minY = Math.min(minY, pos[i * 2 + 1]); maxY = Math.max(maxY, pos[i * 2 + 1]);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const padX = width * 0.08;
  const padY = height * 0.08;
  for (let i = 0; i < count; i += 1) {
    positions[nodes[i]] = {
      x: padX + ((pos[i * 2] - minX) / spanX) * (width - padX * 2),
      y: padY + ((pos[i * 2 + 1] - minY) / spanY) * (height - padY * 2),
      d: degree[i],
    };
  }
  const elapsed = opts.clock ? opts.clock() - started : 0;
  return {
    positions, nodes, edges: namedEdges, hidden: all.length - count,
    degraded: usedIterations < iterations, iterations: usedIterations, ms: elapsed,
  };
}

/** Уровень детализации по масштабу. */
export function lodLevel(scale) {
  if (scale < LOD.dots) return "dots";
  if (scale < LOD.labelsClasses) return "classes";
  return "full";
}

/** Подписи в бюджете: сначала выделенные, потом классы, потом остальные. */
export function labelsFor(model, layout, view, selection, budget) {
  const limit = budget || LABEL_BUDGET;
  const level = lodLevel(view.k);
  if (level === "dots") return new Set(selection || []);
  const selected = new Set(selection || []);
  const candidates = layout.nodes.filter((iri) => {
    if (selected.has(iri)) return false;
    const entity = model.entities[iri];
    if (!entity) return false;
    if (level === "classes") return entity.kind === "class";
    return true;
  }).sort((a, b) => (layout.positions[b]?.d || 0) - (layout.positions[a]?.d || 0));
  const labels = new Set(selected);
  for (const iri of candidates) {
    if (labels.size >= limit) break;
    labels.add(iri);
  }
  return labels;
}

/** Сколько узлов попадает в кадр при данном виде. */
export function nodesInFrame(layout, view, width, height) {
  let count = 0;
  for (const iri of layout.nodes) {
    const point = layout.positions[iri];
    if (!point) continue;
    const x = point.x * view.k + view.x;
    const y = point.y * view.k + view.y;
    if (x >= 0 && y >= 0 && x <= width && y <= height) count += 1;
  }
  return count;
}

export function fitView(layout, width, height, padding) {
  const points = Object.values(layout.positions);
  if (!points.length) return { x: 0, y: 0, k: 1 };
  const pad = padding == null ? 40 : padding;
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const k = Math.max(0.15, Math.min(2.4, Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY)));
  return {
    k,
    x: width / 2 - ((minX + maxX) / 2) * k,
    y: height / 2 - ((minY + maxY) / 2) * k,
  };
}

export function screenToWorld(view, x, y) {
  return { x: (x - view.x) / view.k, y: (y - view.y) / view.k };
}

export function worldToScreen(view, x, y) {
  return { x: x * view.k + view.x, y: y * view.k + view.y };
}

export function hitTest(layout, view, x, y, radius) {
  let best = null;
  let bestDist = radius == null ? 14 : radius;
  for (const iri of layout.nodes) {
    const point = layout.positions[iri];
    if (!point) continue;
    const sx = point.x * view.k + view.x;
    const sy = point.y * view.k + view.y;
    const dist = Math.hypot(sx - x, sy - y);
    if (dist < bestDist) { bestDist = dist; best = iri; }
  }
  return best;
}

export function pointInPolygon(polygon, x, y) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i][0]; const yi = polygon[i][1];
    const xj = polygon[j][0]; const yj = polygon[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Узлы внутри прямоугольной рамки (экранные координаты). */
export function nodesInRect(layout, view, x1, y1, x2, y2) {
  const left = Math.min(x1, x2); const right = Math.max(x1, x2);
  const top = Math.min(y1, y2); const bottom = Math.max(y1, y2);
  const hits = [];
  for (const iri of layout.nodes) {
    const point = layout.positions[iri];
    if (!point) continue;
    const sx = point.x * view.k + view.x;
    const sy = point.y * view.k + view.y;
    if (sx >= left && sx <= right && sy >= top && sy <= bottom) hits.push(iri);
  }
  return hits;
}

export function nodesInPolygon(layout, view, polygon) {
  const hits = [];
  for (const iri of layout.nodes) {
    const point = layout.positions[iri];
    if (!point) continue;
    const sx = point.x * view.k + view.x;
    const sy = point.y * view.k + view.y;
    if (pointInPolygon(polygon, sx, sy)) hits.push(iri);
  }
  return hits;
}

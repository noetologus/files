/* UOEE Atlas 3.0 — атлас знаний: разбор контракта u3ve.knowledge/1.0, поиск,
   дерево, экспорт ветки, контрольные вопросы. Модуль чистый: без DOM и часов. */

export const KNOW_SCHEMA = "u3ve.knowledge/1.0";
export const KNOW_LINK_KINDS = ["ref", "cross", "degen", "cooc"];
const SAFE_TAGS = new Set(["p", "b", "i", "em", "strong", "ul", "ol", "li", "br", "span", "code", "pre", "table", "thead", "tbody", "tr", "td", "th", "sup", "sub", "blockquote", "small", "u", "h4", "h5", "a"]);
const DROP_TAGS = /^(script|style|iframe|object|embed|link|meta|base|form|input|button|textarea|svg|math|template|noscript)$/i;

export function sanitizeHtml(html) {
  const source = String(html == null ? "" : html);
  if (!source) return "";
  const withoutComments = source.replace(/<\!--[\s\S]*?-->/g, "");
  const withoutDangerous = withoutComments.replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form|input|button|textarea|svg|math|template|noscript)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form|input|button|textarea|svg|math|template|noscript)\b[^>]*>/gi, "");
  return withoutDangerous.replace(/<[^>]*>/g, (tag) => {
    const match = /^<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>$/.exec(tag);
    if (!match) return "";
    const closing = match[1] === "/";
    const name = match[2].toLowerCase();
    if (DROP_TAGS.test(name)) return "";
    if (!SAFE_TAGS.has(name)) return "";
    if (name === "a") {
      const href = /href\s*=\s*["']?(https?:\/\/[^"'\s>]+)/i.exec(match[3] || "");
      return href ? `<a href="${href[1]}" target="_blank" rel="noopener">` : "<span>";
    }
    return closing ? `</${name}>` : `<${name}>`;
  });
}

export function buildKnow(raw) {
  if (!raw || raw.schema !== KNOW_SCHEMA) throw new Error("E-KNOW-SCHEMA");
  const nodes = new Array(raw.nodes.length);
  const byId = new Map();
  for (let i = 0; i < raw.nodes.length; i += 1) {
    const row = raw.nodes[i];
    const node = {
      id: row[0],
      type: row[1] || "?",
      label: row[2] || row[0],
      parent: row[3] || null,
      html: row[4] || "",
      group: row[5] || "",
      level: row[6] === "" || row[6] == null ? null : Number(row[6]),
      zone: row[7] || "",
      mode: row[8] || "",
      time: row[9] || "",
      doc: row[10] || "",
      facet: row[11] || "",
      hub: row[12] || "",
      qid: row[13] || "",
      nq: Number(row[14] || 0) || 0,
      qs: Number(row[15] || 0) || 0,
      lower: (row[2] || row[0]).toLowerCase(),
    };
    nodes[i] = node;
    byId.set(node.id, node);
  }
  const children = new Map();
  for (const node of nodes) {
    if (!node.parent) continue;
    const list = children.get(node.parent);
    if (list) list.push(node); else children.set(node.parent, [node]);
  }
  for (const list of children.values()) list.sort((a, b) => a.label.localeCompare(b.label, "ru"));
  const outLinks = new Map();
  const inLinks = new Map();
  for (const link of raw.links || []) {
    const [from, to, weight, kind, note] = link;
    if (!byId.has(from) || !byId.has(to)) continue;
    const entry = { from, to, weight: Number(weight) || 0, kind: kind || "ref", note: note || "" };
    if (!outLinks.has(from)) outLinks.set(from, []);
    outLinks.get(from).push(entry);
    if (!inLinks.has(to)) inLinks.set(to, []);
    inLinks.get(to).push(entry);
  }
  const quizByNode = new Map();
  for (const item of raw.quiz || []) {
    if (!item.node_id) continue;
    if (!quizByNode.has(item.node_id)) quizByNode.set(item.node_id, []);
    quizByNode.get(item.node_id).push(item);
  }
  const root = nodes.find((node) => !node.parent) || nodes[0];
  return {
    schema: raw.schema,
    meta: raw.meta || {},
    nodes, byId, children, outLinks, inLinks, root,
    links: raw.links || [],
    quiz: raw.quiz || [], quizByNode,
    lex: raw.lex || [],
    types: raw.meta && raw.meta.tcode ? raw.meta.tcode : {},
  };
}

export function knowStats(kb) {
  const byType = {};
  let withHtml = 0;
  let leaves = 0;
  for (const node of kb.nodes) {
    byType[node.type] = (byType[node.type] || 0) + 1;
    if (node.html) withHtml += 1;
    if (!kb.children.has(node.id)) leaves += 1;
  }
  const semantic = (kb.links || []).filter((link) => (Array.isArray(link) ? link[3] : link.kind) !== "cooc").length;
  return { nodes: kb.nodes.length, links: kb.links.length, semantic, withHtml, leaves, byType,
    quiz: kb.quiz.length, lex: kb.lex.length, roots: kb.nodes.filter((node) => !node.parent).length };
}

export function knowSearch(kb, query, limit) {
  const text = String(query || "").trim().toLowerCase();
  if (text.length < 2) return [];
  const max = limit || 50;
  const hits = [];
  for (const node of kb.nodes) {
    const at = node.lower.indexOf(text);
    if (at >= 0) hits.push({ id: node.id, label: node.label, type: node.type, at, label_len: node.label.length });
    if (hits.length >= max * 4) break;
  }
  hits.sort((a, b) => (a.at - b.at) || (a.label_len - b.label_len));
  return hits.slice(0, max);
}

export function knowPath(kb, id) {
  const chain = [];
  let node = kb.byId.get(id);
  let guard = 0;
  while (node && guard < 64) {
    chain.unshift(node);
    node = node.parent ? kb.byId.get(node.parent) : null;
    guard += 1;
  }
  return chain;
}

export function knowRows(kb, options) {
  const opts = options || {};
  const expanded = opts.expanded || new Set();
  const rows = [];
  const matches = opts.matches ? new Set(opts.matches) : null;
  if (matches) {
    for (const id of matches) {
      const node = kb.byId.get(id);
      if (!node) continue;
      rows.push({ node, depth: knowPath(kb, id).length - 1, path: knowPath(kb, id).map((n) => n.label).join(" › ") });
      if (rows.length >= (opts.limit || 200)) break;
    }
    return rows;
  }
  const limit = opts.limit || 400;
  const force = Boolean(opts.type || opts.group);
  const walk = (node, depth) => {
    if (rows.length >= limit) return;
    const pass = (!opts.type || node.type === opts.type) && (!opts.group || node.group === opts.group);
    if (pass) rows.push({ node, depth, path: "" });
    const kids = kb.children.get(node.id) || [];
    if (!kids.length) return;
    if (!force && !expanded.has(node.id) && depth >= (opts.autoDepth || 0)) return;
    for (const kid of kids) walk(kid, depth + 1);
  };
  if (kb.root) walk(kb.root, 0);
  return rows;
}

export function knowBranch(kb, id, options) {
  const opts = options || {};
  const limit = opts.limit || 5000;
  const out = [];
  let truncated = false;
  const walk = (node, depth) => {
    if (out.length >= limit) { truncated = true; return; }
    out.push({ id: node.id, label: node.label, type: node.type, depth });
    for (const kid of kb.children.get(node.id) || []) walk(kid, depth + 1);
  };
  const start = kb.byId.get(id);
  if (start) walk(start, 0);
  return { nodes: out, truncated };
}

export function knowMarkdown(kb, id, options) {
  const branch = knowBranch(kb, id, options);
  const head = `# ${kb.byId.get(id) ? kb.byId.get(id).label : id}\n\n`;
  const body = branch.nodes.slice(1).map((n) => `${"  ".repeat(Math.max(0, n.depth - 1))}- ${n.label} _(${n.type})_`).join("\n");
  const tail = branch.truncated ? "\n\n… ветка усечена по лимиту" : "";
  return head + body + tail + "\n";
}

export function knowJson(kb, id, options) {
  const limit = (options && options.limit) || 5000;
  let count = 0;
  let truncated = false;
  const walk = (node) => {
    if (count >= limit) { truncated = true; return null; }
    count += 1;
    const kids = (kb.children.get(node.id) || []).map(walk).filter(Boolean);
    return { id: node.id, type: node.type, label: node.label, children: kids };
  };
  const start = kb.byId.get(id);
  const payload = start ? walk(start) : null;
  return { schema: "u3ve.knowledge.branch/1.0", root: payload, truncated };
}

export function quizAnswerIsRight(item, answer) {
  if (!item) return false;
  if (item.kind === "choice") return String(answer || "").trim() === String(item.answer || "").trim();
  const norm = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return norm(answer).includes(norm(item.answer)) && norm(item.answer).length > 0;
}

export function quizProgress(kb, done) {
  const total = kb.quiz.length;
  const answered = Object.keys(done || {}).length;
  return { total, answered, percent: total ? Math.round((answered / total) * 100) : 0 };
}

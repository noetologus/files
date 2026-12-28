/* UOEE Atlas v2.0 — RDF: разбор (Turtle/N-Triples/JSON-LD) и сериализация. Без DOM. */
import {
  RDF_TYPE, RDFS_LABEL, RDFS_COMMENT, RDFS_DOMAIN, RDFS_RANGE, RDFS_SUBCLASS,
  RDFS_SUBPROPERTY, OWL_DISJOINT, OWL_INVERSE, OWL_EQUIVALENT_CLASS, XSD_STRING,
  shortIri, nsOf,
} from "./10_core.js";

const PUNCT = new Set([".", ";", ",", "[", "]", "(", ")"]);
const RDF_FIRST = "http://www.w3.org/1999/02/22-rdf-syntax-ns#first";
const RDF_REST = "http://www.w3.org/1999/02/22-rdf-syntax-ns#rest";
const RDF_NIL = "http://www.w3.org/1999/02/22-rdf-syntax-ns#nil";

function iriTerm(value) { return { t: "iri", v: value }; }
function bnodeTerm(value) { return { t: "bnode", v: value }; }
function litTerm(value, lang, dt) {
  const term = { t: "lit", v: value };
  if (lang) term.lang = lang.toLowerCase();
  if (dt) term.dt = dt;
  return term;
}

function unescapeString(raw) {
  return raw.replace(/\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/g, (whole, code) => {
    if (code[0] === "u" || code[0] === "U") return String.fromCodePoint(parseInt(code.slice(1), 16));
    const map = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", '"': '"', "'": "'", "\\": "\\" };
    return map[code] ?? code;
  });
}

function resolveIri(base, ref) {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(ref)) return ref;
  if (!base) return ref;
  if (ref.startsWith("#")) return base.split("#")[0] + ref;
  if (ref.startsWith("//")) return base.split(":")[0] + ":" + ref;
  const clean = base.split("#")[0];
  if (ref.startsWith("/")) {
    const match = clean.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]+)/);
    return (match ? match[1] : "") + ref;
  }
  return clean.slice(0, clean.lastIndexOf("/") + 1) + ref;
}

/** Токенизатор Turtle/N-Triples с указанием строки. */
function tokenize(text) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const push = (type, value, extra) => tokens.push({ type, value, line, ...(extra || {}) });
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") { line += 1; i += 1; continue; }
    if (ch === " " || ch === "\t" || ch === "\r") { i += 1; continue; }
    if (ch === "#") { while (i < text.length && text[i] !== "\n") i += 1; continue; }
    if (ch === "<") {
      if (text.startsWith("<<", i)) { push("unsupported", "<<", { reason: "RDF-star" }); i += 2; continue; }
      let j = i + 1;
      let value = "";
      while (j < text.length && text[j] !== ">") {
        if (text[j] === "\n") line += 1;
        if (text[j] === "\\") { value += text[j] + text[j + 1]; j += 2; continue; }
        value += text[j]; j += 1;
      }
      push("iri", unescapeString(value));
      i = j + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const triple = text.startsWith(ch.repeat(3), i);
      const quote = triple ? ch.repeat(3) : ch;
      let j = i + quote.length;
      let raw = "";
      while (j < text.length && !text.startsWith(quote, j)) {
        if (text[j] === "\n") line += 1;
        if (text[j] === "\\") { raw += text[j] + (text[j + 1] ?? ""); j += 2; continue; }
        raw += text[j]; j += 1;
      }
      push("string", unescapeString(raw));
      i = j + quote.length;
      continue;
    }
    if (ch === "@") {
      const match = /^@([a-zA-Z-]+)/.exec(text.slice(i));
      if (match) {
        const word = match[1].toLowerCase();
        if (word === "prefix" || word === "base") { push("directive", word); i += match[0].length; continue; }
        push("lang", word);
        i += match[0].length;
        continue;
      }
    }
    if (ch === "^" && text[i + 1] === "^") { push("dtmark", "^^"); i += 2; continue; }
    if (ch === "_" && text[i + 1] === ":") {
      const match = /^_:([A-Za-z0-9_.-]+)/.exec(text.slice(i));
      if (match) { push("bnode", "_:" + match[1]); i += match[0].length; continue; }
    }
    if (PUNCT.has(ch)) { push("punct", ch); i += 1; continue; }
    if (ch === "a" && /[\s<#]/.test(text[i + 1] ?? " ")) { push("keyword", "a"); i += 1; continue; }
    const pname = /^([A-Za-z_\u00C0-\uFFFF][A-Za-z0-9_\-.%\u00C0-\uFFFF]*)?:([A-Za-z0-9_\-.%~!$&'()*+,;=/?#@\u00C0-\uFFFF]*)/.exec(text.slice(i));
    if (pname) {
      push("pname", pname[1] == null ? `:${pname[2]}` : `${pname[1]}:${pname[2]}`, { prefix: pname[1] ?? "", local: pname[2] });
      i += pname[0].length;
      continue;
    }
    const number = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(i));
    if (number && /[0-9.]/.test(ch) && !/[A-Za-z_]/.test(text[i + number[0].length] ?? " ")) {
      push("number", number[0]);
      i += number[0].length;
      continue;
    }
    const word = /^[A-Za-z]+/.exec(text.slice(i));
    if (word) {
      const lower = word[0].toLowerCase();
      if (lower === "true" || lower === "false") { push("boolean", lower); i += word[0].length; continue; }
      if (lower === "prefix" || lower === "base") { push("directive", lower); i += word[0].length; continue; }
    }
    push("junk", ch);
    i += 1;
  }
  return tokens;
}

function parseTurtle(text, options) {
  const errors = [];
  const loss = {};
  const lose = (key, detail) => { loss[key] = (loss[key] || 0) + 1; if (detail) errors.push(detail); };
  const tokens = tokenize(text);
  let pos = 0;
  const ns = {};
  let base = options && options.base ? options.base : "";
  const triples = [];
  let bnodeSeq = 0;
  const freshBnode = () => bnodeTerm(`_:b${(bnodeSeq += 1)}`);

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const fail = (message, line) => {
    errors.push({ code: "P-SYNTAX", line: line || (peek() ? peek().line : 0), message });
  };
  const expand = (token) => {
    if (token.type === "iri") return resolveIri(base, token.value);
    if (token.type === "pname") {
      const prefix = token.prefix;
      if (!(prefix in ns)) { fail(`префикс «${prefix}:» не объявлен`, token.line); return null; }
      return ns[prefix] + token.local;
    }
    return null;
  };

  function parseSubject() {
    const token = peek();
    if (!token) return null;
    if (token.type === "iri" || token.type === "pname") { next(); const iri = expand(token); return iri ? iriTerm(iri) : null; }
    if (token.type === "bnode") { next(); return bnodeTerm(token.value); }
    if (token.type === "punct" && token.value === "[") {
      next();
      const node = freshBnode();
      parsePredicateObjects(node, true);
      return node;
    }
    if (token.type === "punct" && token.value === "(") {
      next();
      const items = [];
      while (peek() && !(peek().type === "punct" && peek().value === ")")) items.push(parseObject());
      if (peek()) next();
      let head = iriTerm(RDF_NIL);
      for (let k = items.length - 1; k >= 0; k -= 1) {
        const cell = freshBnode();
        triples.push({ s: cell, p: iriTerm(RDF_FIRST), o: items[k] });
        triples.push({ s: cell, p: iriTerm(RDF_REST), o: head });
        head = cell;
      }
      return head;
    }
    if (token.type === "unsupported") { next(); lose("unsupported", { code: "P-UNSUPPORTED", line: token.line, message: token.value }); return null; }
    fail(`ожидался субъект, получено «${token.value}»`, token.line);
    next();
    return null;
  }

  function parseObject() {
    const token = peek();
    if (!token) return null;
    if (token.type === "string") {
      next();
      let lang = null;
      let dt = null;
      if (peek() && peek().type === "lang") { lang = next().value; }
      else if (peek() && peek().type === "dtmark") {
        next();
        const typeToken = next();
        dt = typeToken ? expand(typeToken) : null;
      }
      return litTerm(token.value, lang, dt);
    }
    if (token.type === "number") { next(); return litTerm(token.value, null, XSD_STRING); }
    if (token.type === "boolean") { next(); return litTerm(token.value, null, XSD_STRING); }
    if (token.type === "punct" && (token.value === "[" || token.value === "(")) return parseSubject();
    if (token.type === "unsupported") { next(); lose("unsupported", { code: "P-UNSUPPORTED", line: token.line, message: token.value }); return null; }
    return parseSubject();
  }

  function parsePredicateObjects(subject, openBlock) {
    let closed = false;
    while (pos < tokens.length) {
      const token = peek();
      if (!token) break;
      if (token.type === "punct" && token.value === "]") { next(); closed = true; break; }
      if (token.type === "punct" && token.value === ".") { if (openBlock) { next(); closed = true; } break; }
      let predicate = null;
      if (token.type === "keyword" && token.value === "a") { next(); predicate = iriTerm(RDF_TYPE); }
      else if (token.type === "iri" || token.type === "pname") {
        next();
        const iri = expand(token);
        predicate = iri ? iriTerm(iri) : null;
      } else if (token.type === "punct" && token.value === ";") { next(); continue; }
      else { fail(`ожидался предикат, получено «${token.value}»`, token.line); next(); continue; }
      if (!predicate) continue;
      while (pos < tokens.length) {
        const object = parseObject();
        if (object) triples.push({ s: subject, p: predicate, o: object });
        const after = peek();
        if (after && after.type === "punct" && after.value === ",") { next(); continue; }
        break;
      }
      const tail = peek();
      if (tail && tail.type === "punct" && tail.value === ";") { next(); continue; }
      if (tail && tail.type === "punct" && tail.value === ".") { if (openBlock) { next(); closed = true; } break; }
      if (tail && tail.type === "punct" && tail.value === "]") { next(); closed = true; break; }
      if (!tail) break;
    }
    return closed;
  }

  while (pos < tokens.length) {
    const token = peek();
    if (!token) break;
    if (token.type === "directive") {
      next();
      const isPrefix = token.value === "prefix";
      if (isPrefix) {
        const nameToken = next();
        const iriToken = next();
        if (nameToken && nameToken.type === "pname" && iriToken && iriToken.type === "iri") {
          const iri = iriToken.value;
          ns[nameToken.prefix] = /[#/]$/.test(iri) ? iri : `${iri}#`;
        }
      } else {
        const iriToken = next();
        if (iriToken && iriToken.type === "iri") base = iriToken.value;
      }
      const dot = peek();
      if (dot && dot.type === "punct" && dot.value === ".") next();
      continue;
    }
    const subject = parseSubject();
    if (!subject) { if (peek() && peek().type === "punct" && peek().value === ".") next(); continue; }
    parsePredicateObjects(subject, false);
    const dot = peek();
    if (dot && dot.type === "punct" && dot.value === ".") next();
    else if (dot && dot.type === "junk") { fail(`неожиданный символ «${dot.value}»`, dot.line); next(); }
  }
  return { triples, ns, errors, loss };
}

function parseJsonLd(text, options) {
  const errors = [];
  const loss = {};
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    return { triples: [], ns: {}, errors: [{ code: "P-SYNTAX", line: 1, message: error.message }], loss: {} };
  }
  const context = {};
  const triples = [];
  const nodes = Array.isArray(doc) ? doc : (doc["@graph"] || [doc]);
  const collectContext = (ctx) => {
    if (!ctx) return;
    if (Array.isArray(ctx)) { ctx.forEach(collectContext); return; }
    if (typeof ctx !== "object") return;
    for (const [key, value] of Object.entries(ctx)) {
      if (typeof value === "string") context[key] = value;
      else if (value && typeof value === "object" && value["@id"]) context[key] = value["@id"];
    }
  };
  collectContext(doc["@context"]);
  const expandKey = (key) => {
    if (key === "@type") return RDF_TYPE;
    if (context[key]) return context[key];
    const colon = key.indexOf(":");
    if (colon > 0) {
      const prefix = key.slice(0, colon);
      const local = key.slice(colon + 1);
      if (context[prefix]) return context[prefix] + local;
      if (/^[a-z][a-z0-9+.-]*$/i.test(prefix)) return key;
    }
    loss.unmapped = (loss.unmapped || 0) + 1;
    return null;
  };
  const expandValue = (value, predicate) => {
    if (typeof value === "string") {
      if (predicate === RDF_TYPE) return iriTerm(value);
      return litTerm(value, null, null);
    }
    if (typeof value === "number" || typeof value === "boolean") return litTerm(String(value), null, null);
    if (value && typeof value === "object") {
      if (value["@id"]) return iriTerm(value["@id"]);
      if ("@value" in value) return litTerm(String(value["@value"]), value["@language"], value["@type"]);
      loss.nested = (loss.nested || 0) + 1;
      return null;
    }
    return null;
  };
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const id = node["@id"] || `_:jsonld${triples.length + 1}`;
    const subject = id.startsWith("_:") ? bnodeTerm(id) : iriTerm(id);
    for (const [key, value] of Object.entries(node)) {
      if (key === "@id" || key === "@context") continue;
      const langKey = key.startsWith("@") ? null : /^([^@]+)@([a-zA-Z-]{2,})$/.exec(key);
      const predicate = expandKey(langKey ? langKey[1] : key);
      if (!predicate) continue;
      const lang = langKey ? langKey[2] : null;
      const values = Array.isArray(value) ? value : [value];
      for (const item of values) {
        const object = expandValue(item, predicate);
        if (object && object.t === "lit" && lang) object.lang = lang.toLowerCase();
        if (object) triples.push({ s: subject, p: iriTerm(predicate), o: object });
        else errors.push({ code: "P-UNSUPPORTED", line: 1, message: `поле ${key} не разобрано` });
      }
    }
  }
  const ns = {};
  for (const [key, value] of Object.entries(context)) {
    const prefix = key.replace(/:$/, "");
    if (/^[A-Za-z_][\w-]*$/.test(prefix) && typeof value === "string" && /[#/]$/.test(value)) ns[prefix] = value;
  }
  return { triples, ns, errors, loss };
}

/** Разбор RDF: формат определяется по содержимому, если не задан. */
export function parseRdf(text, options) {
  const source = String(text || "");
  const requested = options && options.format ? options.format : "auto";
  const format = requested === "auto"
    ? (/^\s*[{[]/.test(source) ? "jsonld" : "turtle")
    : requested;
  if (format === "jsonld") return { format, ...parseJsonLd(source, options) };
  if (format === "turtle" || format === "nt" || format === "ntriples") return { format: "turtle", ...parseTurtle(source, options) };
  return { format, triples: [], ns: {}, errors: [{ code: "P-FORMAT", line: 0, message: format }], loss: {} };
}

export function termKey(term) {
  if (!term) return "";
  if (term.t === "lit") return `"${term.v}"${term.lang ? "@" + term.lang : ""}${term.dt ? "^^" + term.dt : ""}`;
  return term.v;
}

export function termIri(term) { return term && (term.t === "iri" || term.t === "bnode") ? term.v : ""; }

const KIND_TYPES = {
  class: "http://www.w3.org/2002/07/owl#Class",
  objectProperty: "http://www.w3.org/2002/07/owl#ObjectProperty",
  datatypeProperty: "http://www.w3.org/2002/07/owl#DatatypeProperty",
  annotationProperty: "http://www.w3.org/2002/07/owl#AnnotationProperty",
  individual: "http://www.w3.org/2002/07/owl#NamedIndividual",
  datatype: "http://www.w3.org/2000/01/rdf-schema#Datatype",
};

/** Сериализация модели в Turtle. */
export function toTurtle(model) {
  const lines = [];
  const ns = {
    rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    rdfs: "http://www.w3.org/2000/01/rdf-schema#",
    owl: "http://www.w3.org/2002/07/owl#",
    xsd: "http://www.w3.org/2001/XMLSchema#",
    ...model.ns,
  };
  const used = new Set();
  const prefixFor = (iri) => {
    const base = nsOf(iri);
    for (const [prefix, value] of Object.entries(ns)) if (value === base) { used.add(prefix); return `${prefix}:${iri.slice(base.length)}`; }
    return `<${iri}>`;
  };
  const literal = (value, lang) => `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"${lang === "en" ? "@en" : lang === "ru" ? "@ru" : ""}`;
  for (const entity of Object.values(model.entities)) {
    const subject = prefixFor(entity.iri);
    const typeIri = KIND_TYPES[entity.kind] || KIND_TYPES.class;
    const parts = [`a ${prefixFor(typeIri)}`];
    for (const [lang, label] of Object.entries(entity.label || {})) {
      if (label) parts.push(`${prefixFor(RDFS_LABEL)} ${literal(label, lang)}`);
    }
    for (const [lang, comment] of Object.entries(entity.comment || {})) {
      if (comment) parts.push(`${prefixFor(RDFS_COMMENT)} ${literal(comment, lang)}`);
    }
    for (const iri of entity.domain || []) parts.push(`${prefixFor(RDFS_DOMAIN)} ${prefixFor(iri)}`);
    for (const iri of entity.range || []) parts.push(`${prefixFor(RDFS_RANGE)} ${prefixFor(iri)}`);
    const subPredicate = entity.kind === "class" ? RDFS_SUBCLASS : RDFS_SUBPROPERTY;
    for (const iri of entity.sub || []) parts.push(`${prefixFor(subPredicate)} ${prefixFor(iri)}`);
    for (const iri of entity.disjoint || []) parts.push(`${prefixFor(OWL_DISJOINT)} ${prefixFor(iri)}`);
    if (entity.inverse) parts.push(`${prefixFor(OWL_INVERSE)} ${prefixFor(entity.inverse)}`);
    for (const iri of entity.same || []) parts.push(`${prefixFor(OWL_EQUIVALENT_CLASS)} ${prefixFor(iri)}`);
    lines.push(`${subject}\n  ${parts.join(" ;\n  ")} .`);
  }
  const known = new Set(Object.keys(model.entities));
  for (const relation of model.relations || []) {
    if (!known.has(relation.s) || !known.has(relation.p)) continue;
    lines.push(`${prefixFor(relation.s)} ${prefixFor(relation.p)} ${prefixFor(relation.o)} .`);
  }
  for (const extra of model.extras || []) {
    const [s, p, o] = extra;
    if (s && s.t === "bnode") continue;
    const object = o.t === "lit"
      ? literal(o.v, o.lang) + (o.dt && o.dt !== XSD_STRING ? `^^<${o.dt}>` : "")
      : prefixFor(o.v);
    lines.push(`${prefixFor(s.v)} ${prefixFor(p.v)} ${object} .`);
  }
  const header = [...used].sort().map((prefix) => `@prefix ${prefix}: <${ns[prefix]}> .`).join("\n");
  return `${header}\n\n${lines.join("\n\n")}\n`;
}

export function toNTriples(model) {
  const lines = [];
  const node = (iri) => `<${iri}>`;
  const literal = (value, lang, dt) => {
    const escaped = String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
    const tail = lang ? `@${lang}` : dt && dt !== XSD_STRING ? `^^<${dt}>` : "";
    return `"${escaped}"${tail}`;
  };
  for (const entity of Object.values(model.entities)) {
    const typeIri = KIND_TYPES[entity.kind] || KIND_TYPES.class;
    lines.push(`${node(entity.iri)} <${RDF_TYPE}> ${node(typeIri)} .`);
    for (const [lang, label] of Object.entries(entity.label || {})) if (label) lines.push(`${node(entity.iri)} <${RDFS_LABEL}> ${literal(label, lang)} .`);
    for (const [lang, comment] of Object.entries(entity.comment || {})) if (comment) lines.push(`${node(entity.iri)} <${RDFS_COMMENT}> ${literal(comment, lang)} .`);
    for (const iri of entity.domain || []) lines.push(`${node(entity.iri)} <${RDFS_DOMAIN}> ${node(iri)} .`);
    for (const iri of entity.range || []) lines.push(`${node(entity.iri)} <${RDFS_RANGE}> ${node(iri)} .`);
    const subPredicate = entity.kind === "class" ? RDFS_SUBCLASS : RDFS_SUBPROPERTY;
    for (const iri of entity.sub || []) lines.push(`${node(entity.iri)} <${subPredicate}> ${node(iri)} .`);
    for (const iri of entity.disjoint || []) lines.push(`${node(entity.iri)} <${OWL_DISJOINT}> ${node(iri)} .`);
    if (entity.inverse) lines.push(`${node(entity.iri)} <${OWL_INVERSE}> ${node(entity.inverse)} .`);
    for (const iri of entity.same || []) lines.push(`${node(entity.iri)} <${OWL_EQUIVALENT_CLASS}> ${node(iri)} .`);
  }
  for (const relation of model.relations || []) {
    if (!model.entities[relation.s] || !model.entities[relation.p]) continue;
    lines.push(`${node(relation.s)} ${node(relation.p)} ${node(relation.o)} .`);
  }
  return lines.join("\n") + "\n";
}

export function toJsonLd(model) {
  const context = {
    rdfs: "http://www.w3.org/2000/01/rdf-schema#",
    owl: "http://www.w3.org/2002/07/owl#",
    xsd: "http://www.w3.org/2001/XMLSchema#",
    ...model.ns,
  };
  const values = (dict) => Object.entries(dict || {})
    .filter(([, text]) => text)
    .map(([lang, text]) => ({ "@value": text, "@language": lang }));
  const refs = (list) => (list || []).map((iri) => ({ "@id": iri }));
  const graph = Object.values(model.entities).map((entity) => {
    const node = { "@id": entity.iri, "@type": [KIND_TYPES[entity.kind] || KIND_TYPES.class] };
    const labels = values(entity.label);
    const comments = values(entity.comment);
    if (labels.length) node[RDFS_LABEL] = labels;
    if (comments.length) node[RDFS_COMMENT] = comments;
    if ((entity.domain || []).length) node[RDFS_DOMAIN] = refs(entity.domain);
    if ((entity.range || []).length) node[RDFS_RANGE] = refs(entity.range);
    if ((entity.sub || []).length) node[entity.kind === "class" ? RDFS_SUBCLASS : RDFS_SUBPROPERTY] = refs(entity.sub);
    if ((entity.disjoint || []).length) node[OWL_DISJOINT] = refs(entity.disjoint);
    if (entity.inverse) node[OWL_INVERSE] = { "@id": entity.inverse };
    if ((entity.same || []).length) node[OWL_EQUIVALENT_CLASS] = refs(entity.same);
    return node;
  });
  return JSON.stringify({ "@context": context, "@graph": graph }, null, 2);
}

export function toCsv(model) {
  const rows = [["subject", "predicate", "object", "kind"]];
  const labelOf = (iri) => {
    const entity = model.entities[iri];
    return entity ? Object.values(entity.label || {})[0] || shortIri(iri) : shortIri(iri);
  };
  for (const relation of model.relations || []) rows.push([labelOf(relation.s), labelOf(relation.p), labelOf(relation.o), "relation"]);
  for (const entity of Object.values(model.entities)) {
    for (const parent of entity.sub || []) rows.push([labelOf(entity.iri), "subClassOf", labelOf(parent), "hierarchy"]);
    for (const domain of entity.domain || []) rows.push([labelOf(entity.iri), "domain", labelOf(domain), "domain"]);
    for (const range of entity.range || []) rows.push([labelOf(entity.iri), "range", labelOf(range), "range"]);
    for (const same of entity.same || []) rows.push([labelOf(entity.iri), "equivalent", labelOf(same), "mapping"]);
  }
  return rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n") + "\n";
}

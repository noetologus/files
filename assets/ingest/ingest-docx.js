/* Minimal DOCX text/equation extractor.
   DOCX is a ZIP with word/document.xml. We read the central directory, inflate
   that one entry with the browser DecompressionStream, and flatten paragraphs
   and OMML runs into text. Images and embedded objects are ignored. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function nameOf(b, start, len) {
    var s = "";
    for (var i = 0; i < len; i++) s += String.fromCharCode(b[start + i]);
    return s;
  }
  function findEOCD(b) {
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65558); i--) {
      if (u32(b, i) === 0x06054b50) return i;
    }
    return -1;
  }
  function entries(b) {
    var eocd = findEOCD(b), out = {};
    if (eocd < 0) return out;
    var count = u16(b, eocd + 10), off = u32(b, eocd + 16);
    for (var i = 0; i < count; i++) {
      if (u32(b, off) !== 0x02014b50) break;
      var method = u16(b, off + 10), csize = u32(b, off + 20), usize = u32(b, off + 24);
      var nlen = u16(b, off + 28), xlen = u16(b, off + 30), clen = u16(b, off + 32);
      var name = nameOf(b, off + 46, nlen);
      var local = u32(b, off + 42);
      var lmethod = u16(b, local + 8), lnlen = u16(b, local + 26), lxlen = u16(b, local + 28);
      var data = local + 30 + lnlen + lxlen;
      out[name] = { name: name, method: method || lmethod, csize: csize, usize: usize, data: data };
      off += 46 + nlen + xlen + clen;
    }
    return out;
  }

  async function inflateRaw(bytes) {
    if (typeof global.DecompressionStream !== "function") throw new Error("DecompressionStream is unavailable in this browser.");
    var stream = new Blob([bytes]).stream().pipeThrough(new global.DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readEntry(b, entry) {
    if (!entry) throw new Error("DOCX entry is missing.");
    var slice = b.slice(entry.data, entry.data + entry.csize);
    if (entry.method === 0) return slice;
    if (entry.method === 8) return inflateRaw(slice);
    throw new Error("Unsupported DOCX compression method " + entry.method + ".");
  }

  function childBy(node, names) {
    var list = (node && node.children) || [];
    for (var i = 0; i < list.length; i++) if (names.indexOf(list[i].local) >= 0) return list[i];
    return null;
  }
  function collect(node) {
    var out = [];
    flatten(node, out);
    return out.join("").replace(/\s+/g, " ").trim();
  }
  function collectChildren(node) {
    var out = [];
    ((node && node.children) || []).forEach(function (c) { flatten(c, out); });
    return out.join("").replace(/\s+/g, " ").trim();
  }
  function flatten(node, out) {
    if (!node) return out;
    var tag = node.local;
    if (tag === "f") {
      var num = childBy(node, ["num"]), den = childBy(node, ["den"]);
      if (num && den) { out.push("((" + collect(num) + ")/(" + collect(den) + "))"); return out; }
    } else if (tag === "sSup" || tag === "sup") {
      var base = childBy(node, ["e", "base"]), sup = childBy(node, ["sup"]);
      if (base && sup) { out.push("(" + collect(base) + ")^(" + collect(sup) + ")"); return out; }
    } else if (tag === "sSub" || tag === "sub") {
      var sbase = childBy(node, ["e", "base"]), sub = childBy(node, ["sub"]);
      if (sbase && sub) { out.push(collect(sbase) + "_" + collect(sub)); return out; }
    } else if (tag === "sSubSup") {
      var b2 = childBy(node, ["e", "base"]), sub2 = childBy(node, ["sub"]), sup2 = childBy(node, ["sup"]);
      if (b2) { out.push("(" + collect(b2) + ")_" + (sub2 ? collect(sub2) : "") + "^" + (sup2 ? collect(sup2) : "")); return out; }
    } else if (tag === "rad") {
      var rbase = childBy(node, ["e", "base"]), deg = childBy(node, ["deg"]);
      if (rbase) {
        out.push(deg && collect(deg) ? "(" + collect(rbase) + ")^(1/(" + collect(deg) + "))" : "sqrt(" + collect(rbase) + ")");
        return out;
      }
    } else if (tag === "d") {
      out.push("(" + collectChildren(node) + ")");
      return out;
    } else if (tag === "func") {
      var fn = childBy(node, ["fName"]), arg = childBy(node, ["e"]);
      if (fn && arg) { out.push(collect(fn) + "(" + collect(arg) + ")"); return out; }
    } else if (tag === "eqArr") {
      var rows = (node.children || []).filter(function (c) { return c.local === "e"; });
      if (rows.length) { out.push(rows.map(collect).join("; ")); return out; }
    } else if (["acc", "bar", "groupChr", "borderBox", "phant", "box"].indexOf(tag) >= 0) {
      out.push(collectChildren(node));
      return out;
    } else if (tag === "m") {
      var mrows = (node.children || []).filter(function (c) { return c.local === "mr"; });
      if (mrows.length) {
        out.push("[" + mrows.map(function (r) {
          return (r.children || []).filter(function (c) { return c.local === "e"; }).map(collect).join(", ");
        }).join("; ") + "]");
        return out;
      }
    }
    if (tag === "t" || tag === "delText") out.push(node.text || "");
    else if (tag === "tab") out.push("\t");
    else if (tag === "br" || tag === "cr") out.push("\n");
    else if (tag === "p") {
      var before = out.length;
      (node.children || []).forEach(function (c) { flatten(c, out); });
      if (out.length > before && out[out.length - 1] !== "\n") out.push("\n");
      return out;
    }
    var mathParent = ["oMath", "oMathPara", "e", "num", "den", "sup", "sub", "fName", "deg", "f"].indexOf(tag) >= 0;
    (node.children || []).forEach(function (c, i, list) {
      if (mathParent && i && c.local === "r" && list[i - 1].local === "r") out.push(" ");
      flatten(c, out);
    });
    return out;
  }

  function extractText(xml) {
    var root = U.IngestXML.parseXML(xml);
    var out = [];
    flatten(root, out);
    return out.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  async function extract(buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var map = entries(bytes);
    var entry = map["word/document.xml"];
    if (!entry) throw new Error("DOCX has no word/document.xml.");
    var xmlBytes = await readEntry(bytes, entry);
    return extractText(new TextDecoder("utf-8").decode(xmlBytes));
  }

  U.IngestDocx = { extract: extract, extractText: extractText, entries: entries };
})(typeof window !== "undefined" ? window : globalThis);

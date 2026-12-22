/* Canonical JSON and SHA-256 for the v30 workbench.

   The workbench needs one identity for a model, a journal, a result and a
   commit, on every machine. JSON.stringify is not that identity: key order
   follows insertion order and 0.1 + 0.2 prints differently across engines.
   This module sorts keys, rounds numbers to 12 significant digits, drops
   volatile fields and hashes the UTF-8 bytes with a small synchronous
   SHA-256. No eval, no crypto.subtle, no clock. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var VOLATILE = {
    at: 1, createdAt: 1, updatedAt: 1, exportedAt: 1, generatedAt: 1,
    ts: 1, latencyMs: 1, computeMs: 1, lastTest: 1
  };

  function numberText(v) {
    if (typeof v !== "number" || !isFinite(v)) throw new TypeError("hash: non-finite number");
    if (v === 0) return "0";
    return String(Number(v.toPrecision(12)));
  }

  function canonical(value, opts) {
    opts = opts || {};
    var omit = opts.omit || VOLATILE;
    var seen = [];
    function walk(v) {
      if (v === null) return "null";
      var t = typeof v;
      if (t === "boolean") return v ? "true" : "false";
      if (t === "number") return numberText(v);
      if (t === "string") return JSON.stringify(v);
      if (t === "undefined" || t === "function" || t === "symbol") return undefined;
      if (t !== "object") throw new TypeError("hash: unsupported " + t);
      if (seen.indexOf(v) >= 0) throw new TypeError("hash: circular reference");
      if (typeof v.toJSON === "function") return walk(v.toJSON());
      seen.push(v);
      var out;
      if (Array.isArray(v)) {
        out = "[" + v.map(function (x) {
          var s = walk(x);
          return s === undefined ? "null" : s;
        }).join(",") + "]";
      } else {
        var keys = Object.keys(v).filter(function (k) {
          if (omit && omit[k]) return false;
          var x = v[k];
          return x !== undefined && typeof x !== "function" && typeof x !== "symbol";
        }).sort();
        out = "{" + keys.map(function (k) {
          var s = walk(v[k]);
          return s === undefined ? null : JSON.stringify(k) + ":" + s;
        }).filter(Boolean).join(",") + "}";
      }
      seen.pop();
      return out;
    }
    var result = walk(value);
    return result === undefined ? "null" : result;
  }

  function utf8(text) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text);
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0xd800 || c >= 0xe000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else {
        i++;
        var d = 0x10000 + (((c & 0x3ff) << 10) | (text.charCodeAt(i) & 0x3ff));
        bytes.push(0xf0 | (d >> 18), 0x80 | ((d >> 12) & 63), 0x80 | ((d >> 6) & 63), 0x80 | (d & 63));
      }
    }
    return new Uint8Array(bytes);
  }

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256Hex(text) {
    var bytes = utf8(String(text));
    var bitLen = bytes.length * 8;
    var padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    var view = new DataView(padded.buffer);
    view.setUint32(padded.length - 4, bitLen >>> 0, false);
    view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000), false);

    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Uint32Array(64);
    for (var off = 0; off < padded.length; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return h.map(function (x) { return ("00000000" + x.toString(16)).slice(-8); }).join("");
  }

  function digest(value, opts) { return "sha256:" + sha256Hex(canonical(value, opts)); }
  function stateHash(ir) { return digest(ir); }
  function journalHash(ops) { return digest((ops || []).map(function (op) { return op; }), { omit: { at: 1, id: 1 } }); }
  function resultHash(result) { return digest(result); }
  function commitId(commit) {
    return "c-" + sha256Hex(canonical({
      parent: commit.parent || null, branch: commit.branch, seq: commit.seq,
      enabled: commit.enabled || {}, stateHash: commit.stateHash, title: commit.title
    })).slice(0, 12);
  }
  function opId(op) {
    var copy = Object.assign({}, op);
    delete copy.at; delete copy.id; delete copy.seq;
    return "op-" + sha256Hex(canonical(copy)).slice(0, 12);
  }

  U.Hash = {
    canonical: canonical, sha256Hex: sha256Hex, digest: digest,
    stateHash: stateHash, journalHash: journalHash, resultHash: resultHash,
    commitId: commitId, opId: opId, VOLATILE: VOLATILE
  };
})(typeof window !== "undefined" ? window : globalThis);

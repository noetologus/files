/* FNV-1a 32-bit over UTF-8 bytes. Test vectors are normative (TZ v21 §4.2). */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var OFFSET = 2166136261, PRIME = 16777619;

  function utf8Bytes(str) {
    var s = String(str == null ? "" : str), out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var d = s.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function hash(str) {
    var bytes = utf8Bytes(str), h = OFFSET;
    for (var i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, PRIME) >>> 0;
    }
    return h >>> 0;
  }
  function hex(str) {
    var h = hash(str).toString(16).toUpperCase();
    while (h.length < 8) h = "0" + h;
    return h;
  }
  var OFFSET64 = 14695981039346656037n, PRIME64 = 1099511628211n, MASK64 = (1n << 64n) - 1n;
  function hash64(str) {
    var bytes = utf8Bytes(str), h = OFFSET64;
    for (var i = 0; i < bytes.length; i++) {
      h ^= BigInt(bytes[i]);
      h = (h * PRIME64) & MASK64;
    }
    return h;
  }
  function hex64(str) {
    var h = hash64(str).toString(16);
    while (h.length < 16) h = "0" + h;
    return h;
  }
  U.FNV1a = { hash: hash, hex: hex, hash64: hash64, hex64: hex64, utf8Bytes: utf8Bytes, OFFSET: OFFSET, PRIME: PRIME };
})(typeof window !== "undefined" ? window : globalThis);
